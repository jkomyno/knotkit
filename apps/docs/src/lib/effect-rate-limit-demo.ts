import { Effect } from 'effect'
import { rateLimitedHandler } from '../guides/effect-rate-limit'

export function createRateLimitDemo(clock: () => number) {
  const handler = rateLimitedHandler((clientId) => Effect.sync(() => Response.json({ clientId })), clock)

  return (clientId: string, count: number): Promise<Response[]> =>
    Effect.runPromise(Effect.forEach(Array.from({ length: count }), () => handler(clientId)))
}
