import { Effect } from 'effect'
import { fixedWindowRateLimiter, keyedRateLimitTable, type KeyedRateLimitTable } from 'knotkit/rate-limit'

export const requestLimit = 3
export const windowMilliseconds = 5_000

export function admitRequest(limits: KeyedRateLimitTable<string>, clientId: string) {
  return Effect.suspend(() => {
    const decision = limits.take(clientId, 1)

    return decision.outcome === 'allowed' ? Effect.void : Effect.fail(decision)
  })
}

export function rateLimitedHandler<E, R>(
  handle: (clientId: string) => Effect.Effect<Response, E, R>,
  clock: () => number = () => Math.floor(performance.now()),
) {
  const limits = keyedRateLimitTable<string>({
    clock,
    maxKeyCount: 1024,
    whenFull: 'refuse',
    meter: (meterClock) =>
      fixedWindowRateLimiter({ capacity: requestLimit, windowDuration: windowMilliseconds, clock: meterClock }),
  })

  return (clientId: string): Effect.Effect<Response, E, R> =>
    Effect.matchEffect(admitRequest(limits, clientId), {
      onSuccess: () => handle(clientId),
      onFailure: (decision) => {
        if (decision.outcome !== 'denied') {
          return Effect.succeed(Response.json({ error: decision.outcome }, { status: 503 }))
        }

        const retryAfter = Math.ceil(decision.retryAfter / 1000)

        return Effect.succeed(
          Response.json(
            { error: 'too_many_requests' },
            { status: 429, headers: { 'Retry-After': String(retryAfter) } },
          ),
        )
      },
    })
}
