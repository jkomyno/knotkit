import { layoutRows } from '@knotkit/testing'
import { MINIMIZER_INDEX_KINDS, MINIMIZER_INDEX_LAYOUTS, READ_CLUSTERING_PRESETS, minimizerWindow } from 'src'

describe('MINIMIZER_INDEX_LAYOUTS', () => {
  it('keys every layout the enumeration names, in enum order', () => {
    expect(Object.keys(MINIMIZER_INDEX_LAYOUTS)).toEqual([...MINIMIZER_INDEX_KINDS])
    expect(Object.keys(READ_CLUSTERING_PRESETS)).toEqual([...MINIMIZER_INDEX_KINDS])
  })

  it('freezes the tables and the enumeration', () => {
    expect(Object.isFrozen(MINIMIZER_INDEX_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(READ_CLUSTERING_PRESETS)).toBe(true)
    expect(Object.isFrozen(MINIMIZER_INDEX_KINDS)).toBe(true)
  })

  it.each(layoutRows(MINIMIZER_INDEX_KINDS, MINIMIZER_INDEX_LAYOUTS))(
    'builds the layout it is keyed by: %s',
    (kind, create) => {
      const index = create()
      expect(index.kind).toBe(kind)
      expect(Object.isFrozen(index)).toBe(true)
      expect([index.size, index.representativeCount, index.postingCount]).toEqual([0, 0, 0])
    },
  )

  it.each(layoutRows(MINIMIZER_INDEX_KINDS, READ_CLUSTERING_PRESETS))(
    'pairs each index with the shared deque: %s',
    (kind, layout) => {
      expect(layout.createIndex().kind).toBe(kind)
      expect(layout.createWindow).toBe(minimizerWindow)
    },
  )
})
