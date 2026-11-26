import { slidingWindowCounterRateLimiter } from 'knotkit/rate-limit'

export default function example(): unknown[] {
  let now = 999
  const meter = slidingWindowCounterRateLimiter({ capacity: 2, windowDuration: 1_000, clock: () => now })
  const burst = meter.take(2)

  now = 1_000
  return [burst, meter.peek(1)]
}
