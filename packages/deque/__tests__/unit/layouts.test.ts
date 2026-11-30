import { describe, expect, it } from 'bun:test'
import { DEQUE_KINDS, __DEQUE_LAYOUTS } from '../../src'

describe('__DEQUE_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(__DEQUE_LAYOUTS).toSorted()).toEqual([...DEQUE_KINDS].toSorted())
  })

  it('builds a deque reporting the kind it is keyed by', () => {
    for (const kind of DEQUE_KINDS) {
      expect(__DEQUE_LAYOUTS[kind]().kind).toBe(kind)
    }
  })

  it('rejects mutation, so a caller cannot swap a layout out from under a sweep', () => {
    expect(Object.isFrozen(__DEQUE_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(DEQUE_KINDS)).toBe(true)
  })
})
