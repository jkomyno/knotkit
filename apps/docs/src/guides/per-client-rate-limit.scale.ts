import { fixedWindowRateLimiter, keyedRateLimitTable } from 'knotkit/rate-limit'

let now = 0

const limits = keyedRateLimitTable<string>({
  maxKeyCount: 1_000,
  whenFull: 'refuse',
  clock: () => now,
  meter: (clock) => fixedWindowRateLimiter({ capacity: 2, windowDuration: 1_000, clock }),
})

function requests(firstClient: number, endClient: number, each: number): Record<string, number> {
  const outcomes: Record<string, number> = {}

  for (let client = firstClient; client < endClient; client += 1) {
    for (let request = 0; request < each; request += 1) {
      const { outcome } = limits.take(`client-${client}`, 1)

      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1
    }
  }

  return outcomes
}

// 4,000 clients, three requests each, inside one window, into a table that holds 1,000.
requests(0, 4_000, 3) // { allowed: 2000, denied: 1000, refused: 9000 }
limits.size // 1000

// One window later the first 1,000 meters are fresh, so the table forgets them to admit new clients.
now = 1_000
requests(1_000, 4_000, 1) // { allowed: 1000, refused: 2000 }
limits.size // 1000
