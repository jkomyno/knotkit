import { describe, expect, it } from 'bun:test'
import { layoutRows } from 'knotkit/testing'
import { MINIMIZER_INDEX_KINDS, __MINIMIZER_INDEX_LAYOUTS } from 'src'

describe('__MINIMIZER_INDEX_LAYOUTS', () => {
  it('keys every layout the enumeration names, in enum order', () => {
    expect(Object.keys(__MINIMIZER_INDEX_LAYOUTS)).toEqual([...MINIMIZER_INDEX_KINDS])
  })

  it('freezes the table and the enumeration', () => {
    expect(Object.isFrozen(__MINIMIZER_INDEX_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(MINIMIZER_INDEX_KINDS)).toBe(true)
  })

  it.each(layoutRows(MINIMIZER_INDEX_KINDS, __MINIMIZER_INDEX_LAYOUTS))(
    'builds the layout it is keyed by: %s',
    (kind, create) => {
      const index = create()

      expect(index.kind).toBe(kind)
      expect(Object.isFrozen(index)).toBe(true)
      expect([index.size, index.postingCount]).toEqual([0, 0])
    },
  )
})
