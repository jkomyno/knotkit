import { expect } from 'bun:test'

export function assertRelative(actual: number, expected: number, tolerance = 1e-15): void {
  const difference = actual === expected ? 0 : Math.abs(actual - expected)
  const limit = Number.isFinite(expected) ? tolerance * Math.abs(expected) : 0

  expect(difference).toBeLessThanOrEqual(limit)
}
