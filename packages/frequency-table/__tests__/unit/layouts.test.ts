import { FREQUENCY_TABLE_KINDS, FREQUENCY_TABLE_LAYOUTS } from '../../src'

describe('FREQUENCY_TABLE_LAYOUTS', () => {
  it('holds one factory per kind, in FREQUENCY_TABLE_KINDS order', () => {
    expect(Object.keys(FREQUENCY_TABLE_LAYOUTS)).toEqual(FREQUENCY_TABLE_KINDS)
  })

  it('builds a frequency table reporting the kind it is keyed by', () => {
    for (const kind of FREQUENCY_TABLE_KINDS) {
      expect(FREQUENCY_TABLE_LAYOUTS[kind](0).kind).toBe(kind)
    }
  })

  it('rejects mutation, so a caller cannot swap a layout out from under a sweep', () => {
    expect(Object.isFrozen(FREQUENCY_TABLE_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(FREQUENCY_TABLE_KINDS)).toBe(true)
  })
})
