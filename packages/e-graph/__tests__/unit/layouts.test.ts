import { describe, expect, it } from 'bun:test'
import { E_GRAPH_KINDS, __E_GRAPH_LAYOUTS } from '../../src'

describe('__E_GRAPH_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(__E_GRAPH_LAYOUTS).toSorted()).toEqual([...E_GRAPH_KINDS].toSorted())
  })

  it('builds an e-graph reporting the kind it is keyed by', () => {
    for (const kind of E_GRAPH_KINDS) {
      expect(__E_GRAPH_LAYOUTS[kind]().kind).toBe(kind)
    }
  })

  it('rejects mutation, so a caller cannot swap a layout out from under a sweep', () => {
    expect(Object.isFrozen(__E_GRAPH_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(E_GRAPH_KINDS)).toBe(true)
  })
})
