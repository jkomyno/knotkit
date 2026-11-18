import fc from 'fast-check'
import { DISTANCE_KINDS, DISTANCE_RULES, euclideanDistance, geographicDistance } from 'src'

describe('euclideanDistance', () => {
  it.each([
    { from: { x: 0, y: 0 }, to: { x: 3, y: 4 }, distance: 5 },
    { from: { x: 0, y: 0 }, to: { x: 1, y: 1 }, distance: 1 },
    { from: { x: 0, y: 0 }, to: { x: 2, y: 2 }, distance: 3 },
    { from: { x: -5, y: -5 }, to: { x: -5, y: -5 }, distance: 0 },
  ])('rounds $from to $to to $distance', ({ from, to, distance }) => {
    expect(euclideanDistance(from, to)).toBe(distance)
  })

  it('reports the same distance in both directions', () => {
    fc.assert(
      fc.property(
        fc.record({
          from: fc.record({ x: fc.integer(), y: fc.integer() }),
          to: fc.record({ x: fc.integer(), y: fc.integer() }),
        }),
        ({ from, to }) => {
          expect(euclideanDistance(from, to)).toBe(euclideanDistance(to, from))
        },
      ),
    )
  })

  it('rounds to the integer nearest the exact distance, checked in exact integer arithmetic', () => {
    // Coordinates within 2^20 keep every squared distance exact in float64, and
    // far enough from a half-integer root that rounding cannot flip. The check
    // itself never takes a square root: r is nearest when (2r - 1)² <= 4s <= (2r + 1)².
    const coordinate = fc.integer({ min: -(2 ** 20), max: 2 ** 20 })

    fc.assert(
      fc.property(
        fc.record({
          from: fc.record({ x: coordinate, y: coordinate }),
          to: fc.record({ x: coordinate, y: coordinate }),
        }),
        ({ from, to }) => {
          const x = BigInt(from.x - to.x)
          const y = BigInt(to.y - from.y)
          const fourSquared = 4n * (x * x + y * y)
          const rounded = BigInt(euclideanDistance(from, to))

          expect((2n * rounded - 1n) ** 2n <= fourSquared || rounded === 0n).toBe(true)
          expect(fourSquared <= (2n * rounded + 1n) ** 2n).toBe(true)
        },
      ),
    )
  })

  it.each([
    { from: { x: 0, y: 0 }, to: { x: 1e155, y: 0 }, distance: 1e155 },
    { from: { x: 0, y: -1e200 }, to: { x: 0, y: 1e200 }, distance: 2e200 },
    { from: { x: 3e300, y: 0 }, to: { x: 0, y: 4e300 }, distance: Math.hypot(3e300, 4e300) },
  ])('keeps the representable distance from $from to $to when its square overflows', ({ from, to, distance }) => {
    expect(euclideanDistance(from, to)).toBe(distance)
  })

  it('reports Infinity only when the distance itself is past the largest double', () => {
    expect(euclideanDistance({ x: -1e308, y: 0 }, { x: 1e308, y: 0 })).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('geographicDistance', () => {
  it('truncates a fractional great-circle distance instead of rounding it', () => {
    // burma14's first two cities are 153.766… km apart.
    expect(geographicDistance({ x: 16.47, y: 96.1 }, { x: 16.47, y: 94.44 })).toBe(153)
  })

  it('reads a coordinate as degrees and decimal minutes', () => {
    // 60 degrees of latitude is a sixth of the great circle: 6378.388 × π / 3 + 1.
    expect(geographicDistance({ x: 60, y: 0 }, { x: 0, y: 0 })).toBe(6680)
  })

  it('adds the TSPLIB kilometre before truncating, so a point is one kilometre from itself', () => {
    expect(geographicDistance({ x: 16.47, y: 96.1 }, { x: 16.47, y: 96.1 })).toBe(1)
  })

  it('reports the same distance in both directions', () => {
    fc.assert(
      fc.property(
        fc.record({
          from: fc.record({
            x: fc.double({ min: -90, max: 90, noNaN: true }),
            y: fc.double({ min: -180, max: 180, noNaN: true }),
          }),
          to: fc.record({
            x: fc.double({ min: -90, max: 90, noNaN: true }),
            y: fc.double({ min: -180, max: 180, noNaN: true }),
          }),
        }),
        ({ from, to }) => {
          expect(geographicDistance(from, to)).toBe(geographicDistance(to, from))
        },
      ),
    )
  })

  it('reports a whole number of kilometres for any pair of coordinates', () => {
    fc.assert(
      fc.property(
        fc.record({
          from: fc.record({
            x: fc.double({ min: -90, max: 90, noNaN: true }),
            y: fc.double({ min: -180, max: 180, noNaN: true }),
          }),
          to: fc.record({
            x: fc.double({ min: -90, max: 90, noNaN: true }),
            y: fc.double({ min: -180, max: 180, noNaN: true }),
          }),
        }),
        ({ from, to }) => {
          const distance = geographicDistance(from, to)

          expect(Number.isSafeInteger(distance)).toBe(true)
          expect(distance).toBeGreaterThanOrEqual(1)
        },
      ),
    )
  })
})

describe('DISTANCE_RULES', () => {
  it('keys every rule by a kind in DISTANCE_KINDS order', () => {
    expect(Object.keys(DISTANCE_RULES)).toEqual([...DISTANCE_KINDS])
  })

  it('binds each kind to its named export', () => {
    expect(DISTANCE_RULES.euclidean).toBe(euclideanDistance)
    expect(DISTANCE_RULES.geographic).toBe(geographicDistance)
  })

  it('freezes the table so a caller cannot swap a rule at runtime', () => {
    expect(Object.isFrozen(DISTANCE_RULES)).toBe(true)
    expect(Object.isFrozen(DISTANCE_KINDS)).toBe(true)
  })
})
