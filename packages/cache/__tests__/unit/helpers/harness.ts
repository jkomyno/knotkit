import { type LayoutRows, layoutRows } from 'knotkit/testing'
import { expect } from 'bun:test'
import { CACHE_KINDS, __CACHE_LAYOUTS, type CacheFactory, type CacheKind, type Clock } from '../../../src'

export const factories: LayoutRows<CacheKind, CacheFactory> = layoutRows(CACHE_KINDS, __CACHE_LAYOUTS)

export interface ManualClock {
  readonly clock: Clock
  readonly setTime: (time: number) => void
}

export function manualClock(start = 0): ManualClock {
  let time = start
  return {
    clock: () => time,
    setTime: (next) => {
      time = next
    },
  }
}

export function invalidInput(code: string): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/cache', _tag: 'InvalidInputError', code })
}

export const weighValue = (_key: unknown, value: number): number => value

export { captureError } from 'knotkit/testing'
