import { describe, expect, it, vi } from 'bun:test'
import { farthestInsertion, tourCost, tspInstance } from 'src'

describe('farthestInsertion', () => {
  it('constructs the hand-computed square tour', () => {
    const instance = tspInstance('square', [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ])
    const tour = farthestInsertion(instance)

    expect(tour).toEqual([0, 1, 2, 3])
    expect(tourCost(instance, tour)).toBe(40)
    expect(Object.isFrozen(tour)).toBe(true)
  })

  it('breaks every distance and insertion tie by the lower index and earlier edge', () => {
    const instance = tspInstance(
      'ties',
      Array.from({ length: 5 }, () => ({ x: 0, y: 0 })),
    )

    expect(farthestInsertion(instance)).toEqual([0, 4, 3, 2, 1])
  })

  it('keeps distance work quadratic', () => {
    const size = 40
    const instance = tspInstance(
      'quadratic-boundary',
      Array.from({ length: size }, (_unused, index) => ({ x: index * 17, y: (index * index) % 101 })),
    )
    const hypot = vi.spyOn(Math, 'hypot')

    try {
      const tour = farthestInsertion(instance)

      expect(tour).toHaveLength(size)
      expect(hypot).toHaveBeenCalled()
      expect(hypot.mock.calls.length).toBeLessThan(6 * size * size)
    } finally {
      hypot.mockRestore()
    }
  })
})
