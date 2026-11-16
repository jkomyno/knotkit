import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { layoutRows } from 'src'

/** A miniature package: two layouts behind one contract, each reporting its kind. */
const KINDS = ['alpha', 'beta'] as const

type MiniKind = (typeof KINDS)[number]

const LAYOUTS: Readonly<Record<MiniKind, (value: number) => { readonly kind: MiniKind; value: number }>> = {
  alpha: (value) => ({ kind: 'alpha', value }),
  beta: (value) => ({ kind: 'beta', value }),
}

describe('layoutRows', () => {
  it('derives one row per kind, in the enum order', () => {
    const rows = layoutRows(KINDS, LAYOUTS)

    expect(rows.map(([kind]) => kind)).toEqual(['alpha', 'beta'])
    expect(rows).toHaveLength(KINDS.length)
  })

  it('pairs each kind with the factory the table keys to it', () => {
    for (const [kind, create] of layoutRows(KINDS, LAYOUTS)) {
      expect(create).toBe(LAYOUTS[kind])
      expect(create(1).kind).toBe(kind)
    }
  })

  it('returns a frozen array so a suite cannot mutate the sweep', () => {
    const rows = layoutRows(KINDS, LAYOUTS)

    expect(Object.isFrozen(rows)).toBe(true)
  })

  it('preserves the enum order and the pairing for every generated table', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), (size) => {
        const kinds = Array.from({ length: size }, (_, index) => `kind-${index}`)
        const table = Object.fromEntries(kinds.map((kind) => [kind, () => kind]))
        const rows = layoutRows(kinds, table)

        return (
          rows.length === kinds.length &&
          rows.every(([kind, create], index) => kind === kinds[index] && create() === kind)
        )
      }),
      { numRuns: 50 },
    )
  })
})
