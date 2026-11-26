import { fixedWindowRateLimiter, keyedRateLimitTable } from 'knotkit/rate-limit'

export default function example(): unknown[] {
  let now = 0
  const clients = keyedRateLimitTable<string>({
    maxKeyCount: 1,
    whenFull: 'refuse',
    clock: () => now,
    meter: (clock) => fixedWindowRateLimiter({ capacity: 1, windowDuration: 1_000, clock }),
  })
  const first = clients.take('alpha', 1)
  const full = clients.take('beta', 1)

  now = 1_000
  return [first, full, clients.take('beta', 1)]
}
