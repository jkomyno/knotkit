import { splitmix32 } from '@knotkit/prng'
import { scriptedRandomSource } from '@knotkit/testing'
import { closestInsertion, farthestInsertion, tourLength } from 'src'
import { buildInstance, LINE, SQUARE } from '../support/instances'

/** A fresh source whose only draw is zero, which `uniformInt` maps to vertex 0 for any vertex count. */
function startAtZero(): () => number {
  return scriptedRandomSource([0]).source
}

describe('closestInsertion', () => {
  it('starts at the drawn vertex and inserts the vertex nearest the circuit', () => {
    const instance = buildInstance(LINE)
    const scripted = scriptedRandomSource([0])
    const result = closestInsertion(instance, { random: scripted.source })

    expect(result.tour).toEqual([0, 4, 3, 2, 1])
    expect(result.length).toBe(200)
    expect(result.length).toBe(tourLength(instance, result.tour))
    expect(scripted.drawsConsumed()).toBe(1)
  })

  it('inserts inside the circuit where that adds the least length', () => {
    // From [0, 2, 1], vertex 3 costs 6 between 0 and 2 and 14 on either other edge.
    const instance = buildInstance(SQUARE)
    const result = closestInsertion(instance, { random: startAtZero() })

    expect(result.tour).toEqual([0, 3, 2, 1])
    expect(result.length).toBe(40)
  })

  it('builds the same tour from the same seed', () => {
    const instance = buildInstance(LINE)

    expect(closestInsertion(instance, { random: splitmix32(7) })).toEqual(
      closestInsertion(instance, { random: splitmix32(7) }),
    )
  })

  it('starts from a different vertex on a different seed', () => {
    const instance = buildInstance(LINE)
    const tours = [0, 1, 2, 3, 4].map((seed) => closestInsertion(instance, { random: splitmix32(seed) }).tour.join(','))

    expect(new Set(tours).size).toBeGreaterThan(1)
  })

  it('returns the trivial tour for a one-vertex instance', () => {
    expect(closestInsertion(buildInstance([{ x: 1, y: 1 }]), { random: splitmix32(0) })).toEqual({
      tour: [0],
      length: 0,
    })
  })
})

describe('farthestInsertion', () => {
  it('inserts the vertex farthest from the circuit, not the nearest', () => {
    const instance = buildInstance(LINE)
    const result = farthestInsertion(instance, { random: startAtZero() })

    expect(result.tour).toEqual([0, 2, 3, 4, 1])
    expect(result.length).toBe(200)
    expect(result.length).toBe(tourLength(instance, result.tour))
  })

  it('chooses differently from closest insertion on the same instance', () => {
    const instance = buildInstance(LINE)

    expect(farthestInsertion(instance, { random: startAtZero() }).tour).not.toEqual(
      closestInsertion(instance, { random: startAtZero() }).tour,
    )
  })

  it('builds the same tour from the same seed', () => {
    const instance = buildInstance(LINE)

    expect(farthestInsertion(instance, { random: splitmix32(7) })).toEqual(
      farthestInsertion(instance, { random: splitmix32(7) }),
    )
  })

  it('returns a permutation on the square', () => {
    const instance = buildInstance(SQUARE)
    const result = farthestInsertion(instance, { random: startAtZero() })

    expect([...result.tour].toSorted((left, right) => left - right)).toEqual([0, 1, 2, 3])
    expect(result.length).toBe(tourLength(instance, result.tour))
  })
})

describe('insertion start', () => {
  it('takes a distinct vertex at distance zero as the nearest neighbor of the start', () => {
    // Vertex 1 rounds to distance 0 from vertex 0; upstream skipped zero-weight
    // entries and would pair vertex 0 with vertex 2 instead.
    const instance = buildInstance([
      { x: 0, y: 0 },
      { x: 0.4, y: 0 },
      { x: 2, y: 0 },
    ])

    expect(instance.distance(0, 1)).toBe(0)
    // Pairing 0 with 1 leaves 2 to be inserted after 0; pairing 0 with 2 would give [0, 1, 2].
    expect(closestInsertion(instance, { random: startAtZero() }).tour).toEqual([0, 2, 1])
    expect(farthestInsertion(instance, { random: startAtZero() }).tour).toEqual([0, 2, 1])
  })
})

describe('insertion randomness', () => {
  it.each([
    ['closestInsertion', closestInsertion],
    ['farthestInsertion', farthestInsertion],
  ] as const)('%s retries a rejected draw for its starting vertex', (_name, solve) => {
    // The 32-bit draw 2^32 - 1 falls in the rejection region for a bound of 3, so uniformInt draws again.
    const scripted = scriptedRandomSource([4_294_967_295, 0])
    const result = solve(buildInstance(LINE.slice(0, 3)), { random: scripted.source })

    expect(result.tour[0]).toBe(0)
    expect(scripted.drawsConsumed()).toBe(2)
  })

  it('surfaces the random source failure from @knotkit/prng', () => {
    expect(() => closestInsertion(buildInstance(SQUARE), { random: () => 1 })).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/prng', code: 'INVALID_SOURCE_VALUE' }),
    )
  })
})
