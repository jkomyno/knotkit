import { fixedWindowRateLimiter, keyedRateLimitTable } from 'knotkit/rate-limit'

let now = 0

const limits = keyedRateLimitTable<string>({
  maxKeyCount: 1,
  whenFull: 'refuse',
  clock: () => now,
  meter: (clock) => fixedWindowRateLimiter({ capacity: 2, windowDuration: 1_000, clock }),
})

limits.take('client-a', 1) // { outcome: 'allowed', untracked: false }
limits.take('client-a', 1) // { outcome: 'allowed', untracked: false }
limits.take('client-a', 1) // { outcome: 'denied', retryAfter: 1_000 }
limits.take('client-b', 1) // { outcome: 'refused' }, the only slot holds a client in debt
now = 1_000
limits.take('client-b', 1) // { outcome: 'allowed', untracked: false }, client-a's window ended, so the table forgot it
limits.take('client-b', 3) // { outcome: 'never-fits' }, no wait makes weight 3 fit a capacity of 2
limits.size // 1
