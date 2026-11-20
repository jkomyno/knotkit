import { numberOrder } from 'knotkit/heap'
import { ORDERED_MAP_KINDS, ORDERED_MAP_LAYOUTS } from '../../src'

describe('ORDERED_MAP_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(ORDERED_MAP_LAYOUTS).toSorted()).toEqual([...ORDERED_MAP_KINDS].toSorted())
  })

  it('builds an ordered map reporting the kind it is keyed by', () => {
    for (const kind of ORDERED_MAP_KINDS) {
      expect(ORDERED_MAP_LAYOUTS[kind](numberOrder).kind).toBe(kind)
    }
  })

  it('rejects mutation, so a caller cannot swap a layout out from under a sweep', () => {
    expect(Object.isFrozen(ORDERED_MAP_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(ORDERED_MAP_KINDS)).toBe(true)
  })
})
