import { describe, expect, it } from 'bun:test'
import { subtractProjection } from 'src/subtract-projection'

describe('subtractProjection', () => {
  it('leaves an orthogonal residual and returns its squared length', () => {
    const direction = Float64Array.of(0.6, 0.8)
    const residual = Float64Array.of(1, 2)

    expect(subtractProjection(residual, direction)).toBeCloseTo(0.16, 14)
    expect(residual[0]).toBeCloseTo(-0.32, 14)
    expect(residual[1]).toBeCloseTo(0.24, 14)
    expect(direction).toEqual(Float64Array.of(0.6, 0.8))
  })

  it('removes a parallel component and preserves a tiny orthogonal component', () => {
    const direction = Float64Array.of(1, 0)
    const parallel = Float64Array.of(-2, 0)
    const nearParallel = Float64Array.of(-2, 1e-12)

    expect(subtractProjection(parallel, direction)).toBe(0)
    expect(parallel).toEqual(Float64Array.of(0, 0))
    expect(subtractProjection(nearParallel, direction)).toBe(1e-12 ** 2)
    expect(nearParallel).toEqual(Float64Array.of(0, 1e-12))
  })

  it('gives squared-length factors for the Gram determinant of three vectors', () => {
    const second = Float64Array.of(1, 3, 0)
    const third = Float64Array.of(1, 2, 4)
    const firstDirection = Float64Array.of(1, 0, 0)
    const secondDirection = Float64Array.of(0, 1, 0)
    const secondSquaredNorm = subtractProjection(second, firstDirection)

    subtractProjection(third, firstDirection)
    const thirdSquaredNorm = subtractProjection(third, secondDirection)
    // The first vector is [2, 0, 0]. The Gram matrix is [[4, 2, 2], [2, 10, 7], [2, 7, 21]].

    expect(third).toEqual(Float64Array.of(0, 0, 4))
    expect(4 * secondSquaredNorm * thirdSquaredNorm).toBe(576)
  })
})
