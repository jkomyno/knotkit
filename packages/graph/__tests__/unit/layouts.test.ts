import { describe, expect, it } from 'vitest'
import * as entrypoint from 'src'
import { GRAPH_KINDS, GRAPH_LAYOUTS } from 'src'
import { factories } from './helpers/harness'

describe('GRAPH_LAYOUTS', () => {
  it('is keyed by exactly the declared kinds, compressed sparse rows first', () => {
    expect(Object.keys(GRAPH_LAYOUTS)).toStrictEqual([...GRAPH_KINDS])
    expect(GRAPH_KINDS[0]).toBe('compressed-sparse-row')
  })

  it('constructs the kind each row is keyed by', () => {
    for (const [kind, create] of factories) {
      expect(create({ vertexCount: 0, directed: false, weighted: false }).kind).toBe(kind)
    }
  })

  it('is frozen, as the kinds array is', () => {
    expect(Object.isFrozen(GRAPH_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(GRAPH_KINDS)).toBe(true)
  })

  it('exports no unqualified factory alias', () => {
    expect('graph' in entrypoint).toBe(false)
    expect('createGraph' in entrypoint).toBe(false)
    expect(Object.keys(GRAPH_LAYOUTS)).toHaveLength(3)
  })
})
