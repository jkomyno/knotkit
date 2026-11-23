import assert from 'node:assert/strict'
import type { RateLimitDecision } from '../../../src'

export interface TwoNumberBucket {
  readonly peek: (now: number, weight: number) => RateLimitDecision
  readonly take: (now: number, weight: number) => RateLimitDecision
}

export function twoNumberBucket(capacity: number, windowDuration: number, refillAmount: number): TwoNumberBucket {
  const full = capacity * windowDuration

  let held = full
  let lastMs: number | undefined

  const availableAt = (now: number): number => {
    if (lastMs === undefined) {
      return full
    }

    return Math.min(full, held + (now - lastMs) * refillAmount)
  }

  const leastRetryAfter = (available: number, weight: number): number => {
    const needed = weight * windowDuration
    let low = 1
    let high = capacity * windowDuration

    while (low < high) {
      const middle = Math.floor((low + high) / 2)

      if (Math.min(full, available + middle * refillAmount) >= needed) {
        high = middle
      } else {
        low = middle + 1
      }
    }

    assert.ok(Math.min(full, available + low * refillAmount) >= needed, `no wait up to ${low} fits ${weight}`)
    assert.ok(low === 1 || Math.min(full, available + (low - 1) * refillAmount) < needed, `${low} is not the least`)

    return low
  }

  const decide = (now: number, weight: number, spend: boolean): RateLimitDecision => {
    const available = availableAt(now)

    if (weight > capacity) {
      return { outcome: 'never-fits' }
    }

    if (available >= weight * windowDuration) {
      if (spend) {
        held = available - weight * windowDuration
        lastMs = now
      }

      return { outcome: 'allowed' }
    }

    const retryAfter = leastRetryAfter(available, weight)

    if (spend) {
      held = available
      lastMs = now
    }

    return { outcome: 'denied', retryAfter }
  }

  return {
    peek: (now: number, weight: number): RateLimitDecision => decide(now, weight, false),
    take: (now: number, weight: number): RateLimitDecision => decide(now, weight, true),
  }
}
