import { layoutRows } from '@knotkit/testing'
import fc from 'fast-check'
import { MINIMIZER_INDEX_KINDS, MINIMIZER_INDEX_LAYOUTS } from 'src'

const KEY_DOMAIN = 24

/** Representatives as key lists over a small domain, so keys repeat within and across representatives. */
const representatives = fc.array(fc.array(fc.integer({ min: 0, max: KEY_DOMAIN - 1 }), { maxLength: 10 }), {
  maxLength: 300,
})

describe.each(layoutRows(MINIMIZER_INDEX_KINDS, MINIMIZER_INDEX_LAYOUTS))('%s', (_kind, create) => {
  it('numbers representatives densely and answers every key like a list-of-pairs model', () => {
    fc.assert(
      fc.property(representatives, fc.integer({ min: 1, max: 40 }), (added, checkEvery) => {
        const index = create()
        const model: [number, number][] = []
        const observed: unknown[] = []
        const expected: unknown[] = []
        const ids = added.map((keys, id) => {
          const returned = index.add(keys)
          for (const key of new Set(keys)) {
            model.push([key, id])
          }
          if (id % checkEvery === 0 || id === added.length - 1) {
            for (let key = 0; key < KEY_DOMAIN; key += 1) {
              const visited: number[] = []
              index.forEachPosting(key, (representative) => visited.push(representative))
              observed.push(visited)
              expected.push(model.filter(([k]) => k === key).map(([, r]) => r))
            }
            observed.push([index.size, index.postingCount])
            expected.push([new Set(model.map(([key]) => key)).size, model.length])
          }
          return returned
        })
        expect(ids).toEqual(added.map((_, id) => id))
        expect(observed).toEqual(expected)
      }),
      { seed: 20261119, numRuns: 150 },
    )
  })

  it('keeps no reference to the key list it was given, across a rebuild', () => {
    const index = create()
    const keys = [3, 1]
    index.add(keys)
    keys[0] = 7
    for (let i = 0; i < 64; i += 1) {
      index.add([])
    }
    const holders = (key: number): number[] => {
      const visited: number[] = []
      index.forEachPosting(key, (representative) => visited.push(representative))
      return visited
    }
    expect([holders(3), holders(7)]).toEqual([[0], []])
  })

  it('visits nothing for a key no representative holds, and counts a representative without keys', () => {
    const index = create()
    expect(index.add([])).toBe(0)
    let visits = 0
    index.forEachPosting(5, () => {
      visits += 1
    })
    expect(visits).toBe(0)
    expect([index.size, index.postingCount, index.add([])]).toEqual([0, 0, 1])
  })
})
