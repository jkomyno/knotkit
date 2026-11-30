import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'

import { stateBridge } from '../../src'

interface BenchState {
  readonly count: number
}

const bridge = stateBridge<BenchState>('knotkit/wire/internal-state@1')

describe('stateBridge', () => {
  it('reads back the exact state it attached', () => {
    const structure = {}
    const state = { count: 3 }

    bridge.attach(structure, state)

    expect(bridge.stateOf(structure)).toBe(state)
  })

  it('keeps attached state out of enumeration, spread, and JSON', () => {
    const structure = { visible: 1 }

    bridge.attach(structure, { count: 1 })

    expect(Object.keys(structure)).toEqual(['visible'])
    expect(JSON.stringify(structure)).toBe('{"visible":1}')
    expect({ ...structure }).toEqual({ visible: 1 })
    expect(Object.getOwnPropertySymbols(structure).length).toBe(1)
  })

  it('shares state between two bridges carrying the same key', () => {
    const other = stateBridge<BenchState>('knotkit/wire/internal-state@1')
    const structure = {}
    const state = { count: 7 }

    bridge.attach(structure, state)

    expect(other.stateOf(structure)).toBe(state)
  })

  it('reports no state for a foreign object or a primitive', () => {
    expect(bridge.stateOf({})).toBeUndefined()
    expect(bridge.stateOf(null)).toBeUndefined()
    expect(bridge.stateOf(7)).toBeUndefined()
    expect(bridge.stateOf('text')).toBeUndefined()
  })

  it('never reads inherited or accessor-backed state', () => {
    const state = { count: 1 }
    const inherited = Object.create({ [Symbol.for('knotkit/wire/internal-state@1')]: state })

    let accessorCalls = 0
    const accessor = {}

    Object.defineProperty(accessor, Symbol.for('knotkit/wire/internal-state@1'), {
      get(): BenchState {
        accessorCalls += 1
        return state
      },
    })

    expect(bridge.stateOf(inherited)).toBeUndefined()
    expect(bridge.stateOf(accessor)).toBeUndefined()
    expect(accessorCalls).toBe(0)
  })

  it('rejects a key that does not name a package-scoped bridge', () => {
    for (const key of ['', 'knotkit/wire', 'knotkit/wire/internal-state', 'wire/internal-state@1']) {
      expect(() => stateBridge(key)).toThrowError(expect.objectContaining({ code: 'INVALID_ARGUMENT' }))
    }
  })

  it('rejects a structure that cannot carry an own property', () => {
    expect(() => bridge.attach(Object.freeze({}), { count: 1 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_ARGUMENT' }),
    )
  })

  it('preserves the attached state for every generated value', () => {
    fc.assert(
      fc.property(fc.record({ count: fc.integer() }), (state) => {
        const structure = {}

        bridge.attach(structure, state)

        return bridge.stateOf(structure) === state
      }),
      { numRuns: 50 },
    )
  })
})
