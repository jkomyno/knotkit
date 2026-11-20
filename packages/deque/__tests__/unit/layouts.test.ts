import { DEQUE_KINDS, DEQUE_LAYOUTS } from '../../src'

describe('DEQUE_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(DEQUE_LAYOUTS).toSorted()).toEqual([...DEQUE_KINDS].toSorted())
  })

  it('builds a deque reporting the kind it is keyed by', () => {
    for (const kind of DEQUE_KINDS) {
      expect(DEQUE_LAYOUTS[kind]().kind).toBe(kind)
    }
  })

  it('rejects mutation, so a caller cannot swap a layout out from under a sweep', () => {
    expect(Object.isFrozen(DEQUE_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(DEQUE_KINDS)).toBe(true)
  })
})
